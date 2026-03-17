
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, query, orderBy, limit } from "firebase/firestore";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { readFileSync } from "fs";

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

async function inspectTransactions() {
    console.log("--- BIZAFLOW TRANSACTION INSPECTION ---");
    const txRef = collection(db, "transactions");
    const q = query(txRef, orderBy("timestamp", "desc"), limit(50));
    const snap = await getDocs(q);

    console.log(`Found ${snap.size} recent transactions:`);
    snap.forEach(doc => {
        const data = doc.data();
        console.log(`ID: ${doc.id} | Type: ${data.type} | Amount: ${data.amount}$ | Desc: ${data.description} | Date: ${data.timestamp?.toDate().toISOString()}`);
    });

    console.log("\n--- USER BALANCES ---");
    const usersRef = collection(db, "users");
    const usersSnap = await getDocs(usersRef);
    usersSnap.forEach(doc => {
        const data = doc.data();
        if (data.solde_actuel > 0 || data.solde_performance > 0 || data.balance > 0) {
            console.log(`User: ${data.name || data.businessName} (${data.role}) | UID: ${doc.id} | Solde Actuel: ${data.solde_actuel || 0}$ | Solde Perf: ${data.solde_performance || 0}$ | Balance: ${data.balance || 0}$`);
        }
    });
}

inspectTransactions().catch(console.error);
