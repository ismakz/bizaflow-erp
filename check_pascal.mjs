
import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, query, where } from "firebase/firestore";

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

async function checkPascal() {
    console.log("--- BIZAFLOW USER VERIFICATION ---");
    const q = query(collection(db, "users"), where("name", "==", "Pascal Murhula"));
    const snap = await getDocs(q);

    if (snap.empty) {
        console.log("Pascal Murhula not found by name. Checking substrings...");
        const allUsers = await getDocs(collection(db, "users"));
        const matches = allUsers.docs.filter(u => u.data().name?.toLowerCase().includes("pascal"));
        matches.forEach(u => {
            console.log(`Director: ${u.data().name} | UID: ${u.id} | City: ${u.data().assignedCity}`);
        });

        // Also let's find an agent and a merchant in Goma
        const agents = allUsers.docs.filter(u => u.data().role === 'agent' && u.data().city === 'Goma').slice(0, 1);
        const merchants = allUsers.docs.filter(u => (u.data().role === 'merchant' || u.data().role === 'commerçant') && u.data().city === 'Goma').slice(0, 1);

        agents.forEach(u => console.log(`Agent: ${u.data().name} | UID: ${u.id} | City: ${u.data().city}`));
        merchants.forEach(u => console.log(`Merchant: ${u.data().businessName || u.data().name} | UID: ${u.id} | City: ${u.data().city}`));
    } else {
        snap.forEach(u => {
            console.log(`Director: ${u.data().name} | UID: ${u.id} | City: ${u.data().assignedCity}`);
        });
    }
}

checkPascal().catch(console.error);
