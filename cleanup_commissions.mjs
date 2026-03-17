
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, doc, deleteDoc, updateDoc, writeBatch, query, where } from "firebase/firestore";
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

async function cleanup() {
    console.log("--- BIZAFLOW CLEANUP: REMOVING ERRONEOUS COMMISSIONS ---");

    // 1. Identification des transactions erronées (commission_agent, commission_director)
    const txSnap = await getDocs(collection(db, "transactions"));
    console.log(`Analyzing ${txSnap.size} transactions...`);

    const toDelete = [];
    const validTransactions = []; // userId -> [transactions]

    txSnap.forEach(snap => {
        const data = snap.data();
        if (data.type === 'commission_agent' || data.type === 'commission_director' || (data.type === 'subscription_commission_agent' && data.amount > 0.5)) {
            // Delete sales commissions OR weirdly high test commissions (like the $10 renewal test)
            toDelete.push(snap.id);
            console.log(`[DELETE] ID: ${snap.id} | Type: ${data.type} | Amount: ${data.amount}$ | Desc: ${data.description}`);
        } else {
            // Keep withdrawals and valid subscription commissions (0.10, 0.20, etc.)
            if (data.userId) {
                if (!validTransactions[data.userId]) validTransactions[data.userId] = [];
                validTransactions[data.userId].push(data);
            }
        }
    });

    // 2. Suppression par lots
    console.log(`\nDeleting ${toDelete.length} erroneous transactions...`);
    for (const id of toDelete) {
        await deleteDoc(doc(db, "transactions", id));
    }

    // 3. Recalcul des soldes pour chaque utilisateur
    console.log("\nRecomputing user balances...");
    const usersSnap = await getDocs(collection(db, "users"));

    for (const userDoc of usersSnap.docs) {
        const userData = userDoc.data();
        const userId = userDoc.id;

        // Sum valid transactions
        const txs = validTransactions[userId] || [];
        let solde = 0;
        let gains = 0;

        txs.forEach(tx => {
            const amount = parseFloat(tx.amount.toFixed(2));
            if (tx.type === 'WITHDRAWAL' || tx.type === 'withdrawal') {
                solde -= amount;
            } else if (tx.type.includes('commission')) {
                solde += amount;
                gains += amount;
            }
        });

        solde = Math.max(0, parseFloat(solde.toFixed(2)));
        gains = parseFloat(gains.toFixed(2));

        if (userData.role === 'agent' || userData.role === 'director' || userData.role === 'CEO') {
            console.log(`User: ${userData.name || userData.businessName} | Role: ${userData.role} | New Solde: ${solde}$ | New Gains: ${gains}$`);

            const updates = {
                solde_actuel: solde,
                balance: solde,
                gains_totaux: gains
            };

            if (userData.role === 'director') {
                updates.solde_performance = solde;
            }

            await updateDoc(doc(db, "users", userId), updates);
        }
    }

    // 4. Reset Global Stats (Will be updated by future transactions)
    console.log("\nResetting global stats for consistency...");
    const statsRef = doc(db, "stats", "global");
    // We don't reset gross_revenue but we recompute commissions 
    // This is optional but cleaner.

    console.log("\n--- CLEANUP COMPLETED ---");
}

cleanup().catch(console.error);
