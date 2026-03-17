
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, query, where, doc, updateDoc, increment } from "firebase/firestore";
import path from "path";
import { fileURLToPath } from "url";
import { readFileSync } from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envContent = readFileSync(path.resolve(__dirname, ".env.local"), "utf8");
const env = {};
envContent.split("\n").forEach(line => {
    const [key, value] = line.split("=");
    if (key && value) env[key.trim()] = value.trim();
});

const firebaseConfig = {
    apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function syncCommissions() {
    console.log("--- BIZAFLOW COMMISSION SYNCHRONIZATION ---");

    const usersRef = collection(db, "users");
    const usersSnap = await getDocs(usersRef);

    const commissionTypes = [
        'subscription_commission_agent',
        'commission_agent',
        'subscription_commission_director',
        'commission_director'
    ];

    for (const userDoc of usersSnap.docs) {
        const userData = userDoc.data();
        const userId = userDoc.id;

        console.log(`Processing User: ${userData.name || 'Unknown'} (${userId})`);

        const txRef = collection(db, "transactions");
        const q = query(
            txRef,
            where("userId", "==", userId),
            where("status", "==", "COMPLETED")
        );
        const txSnap = await getDocs(q);

        let totalCommissions = 0;
        txSnap.forEach(tDoc => {
            const tData = tDoc.data();
            if (commissionTypes.includes(tData.type)) {
                totalCommissions += (tData.amount || 0);
            }
        });

        if (totalCommissions > 0) {
            console.log(`- Calculated Total Commissions: ${totalCommissions}$`);

            // For now, we set solde_performance to the sum of commissions 
            // if it was 0 or incorrect. 
            // We also update gains_totaux.

            await updateDoc(doc(db, "users", userId), {
                solde_performance: totalCommissions, // Resetting to correct sum
                gains_totaux: totalCommissions
            });
            console.log(`- UPDATED Profile for ${userData.name}`);
        } else {
            console.log(`- No completed commissions found.`);
        }
    }

    console.log("\n--- SYNC COMPLETED ---");
    process.exit(0);
}

syncCommissions().catch(err => {
    console.error(err);
    process.exit(1);
});
