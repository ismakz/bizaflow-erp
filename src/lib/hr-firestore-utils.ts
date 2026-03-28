import type { DocumentData, QuerySnapshot } from 'firebase/firestore';

/** Documents Firestore → lignes typées avec `id` (souscriptions RH / paie). */
export function mapQueryDocs<T>(snap: QuerySnapshot<DocumentData>): T[] {
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
}
