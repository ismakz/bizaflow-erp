'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import {
    markInAppNotificationRead,
    subscribeInAppNotifications,
    type InAppNotificationRow,
} from '@/lib/employee-my-space';
import { Bell, Check } from 'lucide-react';

export function EmployeeNotificationCenter({ onError }: { onError?: (msg: string) => void }) {
    const { user } = useAuth();
    const { t } = useTranslation();
    const [rows, setRows] = useState<InAppNotificationRow[]>([]);

    useEffect(() => {
        if (!user?.uid) return;
        const u = subscribeInAppNotifications(user.uid, setRows, (e) => onError?.(e.message));
        return () => u();
    }, [user?.uid, onError]);

    const markRead = async (id: string) => {
        try {
            await markInAppNotificationRead(id);
        } catch (e: unknown) {
            onError?.(e instanceof Error ? e.message : String(e));
        }
    };

    return (
        <section className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-3">
            <h2 className="font-bold text-white flex items-center gap-2">
                <Bell className="h-5 w-5 text-rose-400" />
                {t('my_space_notif_center')}
            </h2>
            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {rows.length === 0 ? (
                    <p className="text-sm text-gray-500">{t('my_space_notif_empty')}</p>
                ) : (
                    rows.map((n) => (
                        <div
                            key={n.id}
                            className={`rounded-xl border px-3 py-2 text-sm ${
                                n.read ? 'border-white/5 bg-white/[0.02] opacity-70' : 'border-amber-500/20 bg-amber-500/5'
                            }`}
                        >
                            <div className="flex justify-between gap-2 items-start">
                                <div>
                                    <p className="text-white font-semibold">{n.title || n.type || '—'}</p>
                                    <p className="text-gray-400 text-xs mt-1">{n.message}</p>
                                </div>
                                {!n.read && n.id ? (
                                    <button
                                        type="button"
                                        onClick={() => void markRead(n.id!)}
                                        className="shrink-0 p-1.5 rounded-lg border border-white/10 text-gray-400 hover:text-white hover:bg-white/5"
                                        title={t('my_space_notif_mark_read')}
                                    >
                                        <Check className="h-4 w-4" />
                                    </button>
                                ) : null}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </section>
    );
}
