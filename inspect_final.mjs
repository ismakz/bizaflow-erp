
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, query, where } from "firebase/firestore";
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

async function inspectPascal() {
    console.log("--- INSPECTING PASCAL MURHULA ACCOUNTS ---");
    const usersRef = collection(db, "users");
    const q = query(usersRef, where("role", "==", "director"));
    const snap = await getDocs(q);

    snap.forEach(doc => {
        const data = doc.data();
        if (data.name?.toLowerCase().includes("pascal")) {
            console.log(`UID: ${doc.id} | Name: ${data.name} | City: ${data.assignedCity} | Solde: ${data.solde_actuel}$ | Gains: ${data.gains_totaux}$`);
        }
    });

    console.log("\n--- INSPECTING NEGATIVE BALANCES ---");
    const allUsers = await getDocs(usersRef);
    allUsers.forEach(doc => {
        const data = doc.data();
        if (data.solde_actuel < 0) {
            console.log(`UID: ${doc.id} | Name: ${data.name || data.businessName} | Role: ${data.role} | Solde: ${data.solde_actuel}$`);
        }
    });
}

inspectPascal().catch(console.error);
