import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';

function saleTimestampMs(data: Record<string, unknown>): number {
    const ts = data.timestamp ?? data.createdAt;
    if (ts && typeof (ts as { toDate?: () => Date }).toDate === 'function') {
        return (ts as { toDate: () => Date }).toDate().getTime();
    }
    return 0;
}

/**
 * Somme des ventes `sales` (champ `total`) pour un merchant sur les 12 derniers mois glissants.
 * Lecture côté client — peut être lourde si beaucoup de tickets ; à terme agrégation serveur.
 */
export async function fetchMerchantSalesTotalRolling12m(merchantId: string): Promise<number> {
    if (!merchantId) return 0;
    const end = Date.now();
    const start = end - 366 * 86400000;
    const snap = await getDocs(query(collection(db, 'sales'), where('merchantId', '==', merchantId)));
    let sum = 0;
    snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const ms = saleTimestampMs(d);
        if (ms >= start && ms <= end) {
            sum += Number(d.total) || 0;
        }
    });
    return sum;
}
