
import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc, collection, getDocs, query, where, orderBy, limit } from "firebase/firestore";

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

async function verify() {
    console.log("--- FINAL DATA VERIFICATION ---");

    const agent = await getDoc(doc(db, "users", AGENT_ID));
    const director = await getDoc(doc(db, "users", DIRECTOR_ID));
    const stats = await getDoc(doc(db, "stats", "global"));

    console.log(`Agent (${AGENT_ID}) Balance: ${agent.data()?.solde_actuel}$`);
    console.log(`Director Pascal (${DIRECTOR_ID}) Balance: ${director.data()?.solde_performance}$`);
    console.log(`Global Gross: ${stats.data()?.gross_revenue}$`);
    console.log(`CEO Net: ${stats.data()?.revenus_nets_ceo}$`);

    const paymentsSnap = await getDocs(collection(db, "subscription_payments"));
    const pMatches = paymentsSnap.docs.filter(d => d.data().merchantId === MERCHANT_ID);
    console.log(`Found ${pMatches.length} payments in collection for this merchant.`);
    pMatches.forEach(d => {
        const p = d.data();
        console.log(`- Amount: ${p.amount}$, Type: ${p.type}, Date: ${p.timestamp?.toDate ? p.timestamp.toDate() : 'Now'}`);
    });

    const txSnap = await getDocs(collection(db, "transactions"));
    const tMatches = txSnap.docs.filter(d => d.data().merchantId === MERCHANT_ID);
    console.log("Recent Transactions for Merchant:");
    tMatches.slice(-2).forEach(t => {
        const d = t.data();
        console.log(`- Amount: ${d.amount}, Type: ${d.type}, Desc: ${d.description}`);
    });
    console.log("--- VERIFICATION COMPLETED ---");
    process.exit(0);
}

verify().catch(err => {
    console.error(err);
    process.exit(1);
});
