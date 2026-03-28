import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Service worker minimal pour FCM Web (même config que le client — variables NEXT_PUBLIC_*).
 * Enregistrement : `navigator.serviceWorker.register('/firebase-messaging-sw.js')`.
 */
export async function GET() {
    const cfg = {
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? '',
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
        messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '',
    };

    const body = `/* BIZAFLOW FCM — généré dynamiquement */
importScripts('https://www.gstatic.com/firebasejs/12.9.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.9.0/firebase-messaging-compat.js');
firebase.initializeApp(${JSON.stringify(cfg)});
firebase.messaging();
`;

    return new NextResponse(body, {
        status: 200,
        headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'public, max-age=0, must-revalidate',
        },
    });
}
