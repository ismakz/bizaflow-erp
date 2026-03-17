
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, doc, updateDoc, query, where } from "firebase/firestore";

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

async function resetBalances() {
    console.log("--- BIZAFLOW BALANCE RESET ---");
    const usersSnap = await getDocs(collection(db, "users"));

    for (const userDoc of usersSnap.docs) {
        const userData = userDoc.data();
        if (['agent', 'director'].includes(userData.role)) {
            console.log(`Resetting ${userData.role}: ${userData.name || userDoc.id}`);

            // To be totally safe and follow user request exactly:
            // "Utilise 0.10 * nombre_de_ventes pour l'affichage des commissions"

            const txQuery = query(
                collection(db, "transactions"),
                where("userId", "==", userDoc.id),
                where("type", "in", [
                    "subscription_commission_agent",
                    "subscription_commission_director",
                    "commission_agent",
                    "commission_director"
                ])
            );
            const txSnap = await getDocs(txQuery);
            const transactionCount = txSnap.size;

            const newBalance = parseFloat((transactionCount * 0.10).toFixed(2));

            const updates = {
                solde_actuel: newBalance,
                balance: newBalance,
                gains_totaux: newBalance
            };

            if (userData.role === 'director') {
                updates['solde_performance'] = newBalance;
            }

            await updateDoc(userDoc.ref, updates);
            console.log(` -> Transactions: ${transactionCount} | New Balance: ${newBalance}$`);
        }
    }
    console.log("--- RESET COMPLETED ---");
}

resetBalances().catch(console.error);
