'use client';

import { useCallback } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import { SUPPORTED_LANGUAGES, type Language } from '@/lib/translations';

export function EmployeeLanguageSelector() {
    const { user, profile } = useAuth();
    const { language, setLanguage, t } = useTranslation();

    const persist = useCallback(
        async (lang: Language) => {
            setLanguage(lang);
            if (!user?.uid) return;
            try {
                await updateDoc(doc(db, 'users', user.uid), {
                    preferredLanguage: lang,
                    updatedAt: serverTimestamp(),
                });
            } catch {
                /* ignore */
            }
        },
        [setLanguage, user?.uid]
    );

    if (!profile || (profile.role || '').toLowerCase() !== 'employee') return null;

    return (
        <div className="rounded-2xl border border-white/10 p-4 bg-[#0f172a]/50">
            <label className="block text-xs text-gray-500 mb-2">{t('my_space_language_label')}</label>
            <select
                value={language}
                onChange={(e) => void persist(e.target.value as Language)}
                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
            >
                {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                        {lang.toUpperCase()}
                    </option>
                ))}
            </select>
        </div>
    );
}
