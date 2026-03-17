
import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc } from "firebase/firestore";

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

async function checkFinalBalance() {
    const pascalId = "sJJU5jpqjqTkmom4HChuWDVaVeh1";
    const snap = await getDoc(doc(db, "users", pascalId));
    if (snap.exists()) {
        const d = snap.data();
        console.log(`Pascal Final Balance: ${d.solde_actuel} | Performance: ${d.solde_performance} | Gains Totaux: ${d.gains_totaux}`);
    }
}

checkFinalBalance().catch(console.error);
