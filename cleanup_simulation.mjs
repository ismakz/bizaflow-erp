
import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc, updateDoc, collection, getDocs, query, where, deleteDoc } from "firebase/firestore";

const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const MERCHANT_ID = "GeQsIqRM5ahSwoaAx42wqG2ZN3n1";
const AGENT_ID = "1IxbM3oMfpU4kE9EdTOM9mWmboZ2";
const DIRECTOR_ID = "sJJU5jpqjqTkmom4HChuWDVaVeh1";

async function cleanup() {
    console.log("--- CLEANING UP INCORRECT SIMULATION DATA ($10.00) ---");

    // 1. Deduct from Agent
    const agentSnap = await getDoc(doc(db, "users", AGENT_ID));
    if (agentSnap.exists()) {
        const data = agentSnap.data();
        await updateDoc(doc(db, "users", AGENT_ID), {
            solde_actuel: Math.max(0, parseFloat(((data.solde_actuel || 0) - 0.50).toFixed(2))),
            balance: Math.max(0, parseFloat(((data.balance || 0) - 0.50).toFixed(2))),
            gains_totaux: Math.max(0, parseFloat(((data.gains_totaux || 0) - 0.50).toFixed(2)))
        });
        console.log("Agent balance corrected (-0.50$)");
    }

    // 2. Deduct from Director
    const directorSnap = await getDoc(doc(db, "users", DIRECTOR_ID));
    if (directorSnap.exists()) {
        const data = directorSnap.data();
        await updateDoc(doc(db, "users", DIRECTOR_ID), {
            solde_performance: Math.max(0, parseFloat(((data.solde_performance || 0) - 0.50).toFixed(2))),
            gains_totaux: Math.max(0, parseFloat(((data.gains_totaux || 0) - 0.50).toFixed(2)))
        });
        console.log("Director balance corrected (-0.50$)");
    }

    // 3. Revert Stats
    const statsSnap = await getDoc(doc(db, "stats", "global"));
    if (statsSnap.exists()) {
        const data = statsSnap.data();
        await updateDoc(doc(db, "stats", "global"), {
            gross_revenue: Math.max(0, parseFloat(((data.gross_revenue || 0) - 10.00).toFixed(2))),
            revenus_nets_ceo: Math.max(0, parseFloat(((data.revenus_nets_ceo || 0) - 9.00).toFixed(2))),
            total_commissions_paid: Math.max(0, parseFloat(((data.total_commissions_paid || 0) - 1.00).toFixed(2)))
        });
        console.log("Global stats corrected (-10 gross, -9 net ceo, -1 commissions)");
    }

    // 4. Remove subscription payments for $10
    const paymentsSnap = await getDocs(query(collection(db, "subscription_payments"), where("amount", "==", 10)));
    for (const d of paymentsSnap.docs) {
        await deleteDoc(d.ref);
        console.log(`Deleted $10.00 payment record: ${d.id}`);
    }

    // 5. Remove transactions for $0.50
    const txSnap = await getDocs(query(collection(db, "transactions"), where("amount", "==", 0.50)));
    for (const d of txSnap.docs) {
        await deleteDoc(d.ref);
        console.log(`Deleted $0.50 transaction record: ${d.id}`);
    }

    console.log("--- CLEANUP COMPLETED ---");
    process.exit(0);
}

cleanup().catch(err => {
    console.error(err);
    process.exit(1);
});
