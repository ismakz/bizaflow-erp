"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import { updateUserProfile } from "@/lib/firebase";
import { User, Mail, Phone, Loader2, Save, ArrowLeft, Copy, Share2, Check, Key, Building2 } from "lucide-react";
import { useRouter } from "next/navigation";
import ChangePasswordModal from "@/components/dashboard/ChangePasswordModal";

export default function ProfilePage() {
    const { profile, user: authUser, loading: authLoading } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();

    const [name, setName] = useState("");
    const [businessName, setBusinessName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [province, setProvince] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [copied, setCopied] = useState(false);
    const [message, setMessage] = useState({ type: "", text: "" });
    const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);

    useEffect(() => {
        if (profile) {
            setName(profile.name || "");
            setBusinessName(profile.businessName || "");
            setEmail(profile.email || "");
            setPhone(profile.phone || "");
            setProvince((profile as any)?.province || "");
        }
    }, [profile]);

    const handleCopy = () => {
        if (!profile?.agentCode) return;
        navigator.clipboard.writeText(profile.agentCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        setMessage({ type: "success", text: t('profile.share_success') });
    };

    const handleShare = async () => {
        if (!profile?.agentCode) return;
        const shareData = {
            title: 'BIZAFLOW ERP',
            text: `${t('profile.share_text')}${profile.agentCode}`,
            url: window.location.origin
        };

        try {
            if (navigator.share) {
                await navigator.share(shareData);
            } else {
                handleCopy();
            }
        } catch (err) {
            console.error("Error sharing:", err);
        }
    };

    const handleUpdate = async (e: React.FormEvent) => {
        // ... existing handleUpdate logic ...
        e.preventDefault();
        if (!profile) return;

        setIsSaving(true);
        setMessage({ type: "", text: "" });

        try {
            await updateUserProfile(profile.uid, {
                name,
                businessName,
                email,
                phone,
                province: province?.trim?.() || ""
            });
            setMessage({ type: "success", text: t('profile_updated_toast') });
        } catch (err: any) {
            console.error("Error updating profile:", err);
            setMessage({ type: "error", text: t('error') + ": " + err.message });
        } finally {
            setIsSaving(false);
        }
    };

    if (authLoading) {
        // ... existing loading logic ...
        return (
            <div className="flex h-screen bg-[#0A192F] items-center justify-center">
                <Loader2 className="animate-spin text-[#14B8A6]" size={40} />
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            {/* Header */}
            <div className="flex items-center gap-4">
                <button
                    onClick={() => router.back()}
                    className="p-2 hover:bg-white/5 rounded-xl transition-all text-gray-400 hover:text-white"
                >
                    <ArrowLeft size={24} />
                </button>
                <div>
                    <h1 className="text-3xl font-black text-white tracking-tight">{t('profile_title')}</h1>
                    <p className="text-gray-400 font-medium">{t('profile_desc')}</p>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {/* Avatar Section */}
                <div className="md:col-span-1 space-y-6">
                    <div className="bg-[#112240] p-8 rounded-3xl border border-blue-900/20 text-center space-y-4">
                        <div className="w-24 h-24 bg-gradient-to-br from-[#FF8C00] to-orange-600 rounded-2xl mx-auto flex items-center justify-center text-3xl font-black text-white shadow-xl shadow-orange-900/20 uppercase">
                            {name?.charAt(0) || profile?.name?.charAt(0) || "U"}
                        </div>
                        <div>
                            <h3 className="text-xl font-bold text-white">{name}</h3>
                            <p className="text-xs text-[#FF8C00] font-black uppercase tracking-widest mt-1">
                                {profile?.role}
                            </p>
                        </div>

                        {/* Agent Code Display */}
                        {(profile?.role === 'agent' || profile?.role === 'director') && profile?.agentCode && (
                            <div className="mt-6 p-4 bg-[#0A192F] rounded-2xl border border-blue-900/30 space-y-3">
                                <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest">{t('code_th')}</p>
                                <div className="text-xl font-black text-white tracking-wider font-mono">
                                    {profile.agentCode}
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={handleCopy}
                                        className="flex-1 flex items-center justify-center gap-2 py-2 bg-white/5 hover:bg-white/10 text-white rounded-xl transition-all border border-white/5 text-xs font-bold"
                                    >
                                        {copied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                                        {t('profile.copy_code')}
                                    </button>
                                    <button
                                        onClick={handleShare}
                                        className="p-2 bg-[#FF8C00]/10 hover:bg-[#FF8C00]/20 text-[#FF8C00] rounded-xl transition-all border border-[#FF8C00]/20"
                                        title={t('profile.share_code')}
                                    >
                                        <Share2 size={18} />
                                    </button>
                                </div>
                            </div>
                        )}
                        <div className="pt-4 border-t border-blue-900/10">
                            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mb-1">{t('account_status_label')}</p>
                            <span className="px-3 py-1 bg-green-500/10 text-green-500 text-[10px] font-black rounded-full border border-green-500/20 uppercase">
                                {t('active')}
                            </span>
                        </div>

                        <div className="pt-4">
                            <button
                                type="button"
                                onClick={() => setIsPasswordModalOpen(true)}
                                className="w-full flex items-center justify-center gap-2 py-4 bg-white/5 hover:bg-white/10 text-white rounded-2xl transition-all border border-white/5 text-xs font-black uppercase tracking-widest"
                            >
                                <Key size={16} className="text-[#FF8C00]" />
                                Modifier le mot de passe
                            </button>
                        </div>
                    </div>
                </div>

                {/* Form Section */}
                <div className="md:col-span-2">
                    <form onSubmit={handleUpdate} className="bg-[#112240] p-8 rounded-3xl border border-blue-900/20 space-y-6">
                        {message.text && (
                            <div className={`p-4 rounded-xl text-sm font-bold animate-in zoom-in-95 duration-300 ${message.type === 'success' ? 'bg-green-500/10 text-green-500 border border-green-500/20' : 'bg-red-500/10 text-red-500 border border-red-500/20'
                                }`}>
                                {message.text}
                            </div>
                        )}

                        <div className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">
                                    {t('full_name')}
                                </label>
                                <div className="relative group">
                                    <User className="absolute left-4 top-3.5 text-gray-500 group-focus-within:text-[#FF8C00] transition-colors" size={18} />
                                    <input
                                        type="text"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl pl-12 pr-4 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                        placeholder={t('placeholder_name')}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">
                                    {t('email')}
                                </label>
                                <div className="relative group">
                                    <Mail className="absolute left-4 top-3.5 text-gray-500 group-focus-within:text-[#FF8C00] transition-colors" size={18} />
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl pl-12 pr-4 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                        placeholder={t('placeholder_email')}
                                        required
                                    />
                                </div>
                            </div>

                            {profile?.role === 'merchant' && (
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">
                                        Nom de l'Entreprise
                                    </label>
                                    <div className="relative group">
                                        <Building2 className="absolute left-4 top-3.5 text-gray-500 group-focus-within:text-[#FF8C00] transition-colors" size={18} />
                                        <input
                                            type="text"
                                            value={businessName}
                                            onChange={(e) => setBusinessName(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl pl-12 pr-4 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                            placeholder="Ex: Ma Boutique SARL"
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">
                                    {t('phone_number_label')}
                                </label>
                                <div className="relative group">
                                    <Phone className="absolute left-4 top-3.5 text-gray-500 group-focus-within:text-[#FF8C00] transition-colors" size={18} />
                                    <input
                                        type="tel"
                                        value={phone}
                                        onChange={(e) => setPhone(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl pl-12 pr-4 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                        placeholder={t('placeholder_phone')}
                                    />
                                </div>
                            </div>

                            {(profile as any)?.businessType === 'school' && (
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">
                                        Province (pour impression Smart ID)
                                    </label>
                                    <input
                                        type="text"
                                        value={province}
                                        onChange={(e) => setProvince(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                        placeholder="Ex: Nord-Kivu"
                                    />
                                </div>
                            )}
                        </div>

                        <div className="pt-4">
                            <button
                                type="submit"
                                disabled={isSaving}
                                className="w-full bg-[#FF8C00] hover:bg-orange-600 text-white font-black py-4 rounded-xl shadow-lg shadow-orange-900/20 transition-all active:scale-[0.98] flex items-center justify-center gap-3 disabled:opacity-50"
                            >
                                {isSaving ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />}
                                {t('update_profile_btn')}
                            </button>
                        </div>
                    </form>
                </div>
            </div>

            <ChangePasswordModal
                isOpen={isPasswordModalOpen}
                onClose={() => setIsPasswordModalOpen(false)}
            />
        </div>
    );
}
