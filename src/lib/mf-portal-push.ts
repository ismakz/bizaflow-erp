'use client';

import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { app } from '@/lib/firebase';

export type MfPortalPushResult =
    | 'registered'
    | 'unsupported'
    | 'no_app'
    | 'no_vapid'
    | 'permission_denied'
    | 'failed';

/**
 * Demande la permission notifications, enregistre le SW FCM et envoie le jeton à l’API portail.
 */
export async function registerMfPortalPushToken(
    postToken: (token: string) => Promise<unknown>,
): Promise<MfPortalPushResult> {
    if (typeof window === 'undefined') return 'unsupported';
    if (!(await isSupported())) return 'unsupported';
    if (!app) return 'no_app';

    const vapid = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim();
    if (!vapid) return 'no_vapid';

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return 'permission_denied';

    try {
        const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
            scope: '/',
        });
        await navigator.serviceWorker.ready;
        const messaging = getMessaging(app);
        const token = await getToken(messaging, { vapidKey: vapid, serviceWorkerRegistration: reg });
        if (!token) return 'failed';
        await postToken(token);
        return 'registered';
    } catch {
        return 'failed';
    }
}
