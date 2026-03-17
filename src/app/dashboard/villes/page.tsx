"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import MasterDirectory from "@/components/dashboard/MasterDirectory";
import GenerateInvite from "@/components/dashboard/GenerateInvite";
import { MapPin, ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n-context";

export default function CitiesPage() {
    const { profile: user, loading } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();

    useEffect(() => {
        if (!loading && user) {
            if (user.role?.toLowerCase() !== 'ceo') {
                router.push("/dashboard");
            }
        }
    }, [user, loading, router]);

    if (loading) {
        return (
            <div className="flex h-64 items-center justify-center">
                <Loader2 className="animate-spin text-[#14B8A6]" size={40} />
            </div>
        );
    }

    if (!user || user.role?.toLowerCase() !== 'ceo') return null;

    return (
        <div className="space-y-8 animate-in fade-in duration-700">
            {/* Header */}
            <div>
                <Link href="/dashboard" className="flex items-center gap-2 text-gray-500 hover:text-[#14B8A6] transition-colors mb-4 text-sm font-bold group">
                    <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
                    {t('back_to_dashboard')}
                </Link>
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-blue-500/10 rounded-xl">
                        <MapPin size={32} className="text-blue-400" />
                    </div>
                    <div>
                        <h1 className="text-3xl font-bold">{t('manage_cities')}</h1>
                        <p className="text-gray-400 mt-1">{t('regional_hierarchy_desc')}</p>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Master Directory Section */}
                <div className="lg:col-span-2">
                    <div className="bg-[#112240] rounded-2xl border border-blue-900/30 p-1">
                        <MasterDirectory />
                    </div>
                </div>

                {/* Quick Tools */}
                <div className="space-y-8">
                    <GenerateInvite />

                    <div className="bg-[#112240] p-6 rounded-xl border border-blue-900/30">
                        <h3 className="text-gray-400 text-sm font-medium mb-4 uppercase tracking-wider">{t('admin_note')}</h3>
                        <p className="text-sm text-gray-300 leading-relaxed italic">
                            "{t('ceo_invite_note')}"
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
